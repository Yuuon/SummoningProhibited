import * as base from './v04-desire-case.mjs';
import * as authored from './v04-desire-confrontation-case.mjs';

// Offline slice. The runtime rules below use the same evidence and dialogue as the published case.
const market = 'market';
const counter = 'broker';
const clinic = 'clinic';
const holder = 'hero';
const merchant = 'witch';
const witness = 'weigher';
const scale = 'scale';
const original = {actorId:holder, objectId:'held-contract'};
const mayEscort = {actorPresent:holder, requires:['contract-terms','ledger-read'], excludes:['receipt-verified']};
const escorted = {actorPresent:holder};
const places = new Set([market,counter,merchant,clinic]);
const actionIds = new Set([
  'ask-weigher','ask-witch','ask-clerk','read-ledger','trace-ticket','show-contract','verify-receipt','check-seal',
  'compare-archive','read-wrist','inspect-clinic-record','check-clinic','confirm-identity',
  'equip-camera','shoot-ledger','shoot-contract','show-ledger-photo',
  'invite-parties','hear-offer','agree-price','settle-one','settle-two',authored.returnRule.actionId,
]);
const invalidArgs = '请使用当前动作所列的目标与核验记录。';
const evidenceHints = {invalidArgs,alreadyDone:'这项核查已记入案卷。',evidenceRequired:'请先核对相关原始材料。'};
const exposure = {
  checkPrerequisitesBeforeTime:true,
  publicHints:{...evidenceHints,insufficientTime:'剩余时间不足以完成拍摄。'},
};
const sceneRules = {
  'invite-parties':{
    negotiation:'convene',requiresConfirmation:false,publicHints:{invalidArgs},
    actorMoves:[{actorId:merchant,to:market}],
    labelVariants:[{
      when:{completedAction:'hear-offer'},label:'返回原争点 · 请双方回到公秤',
      detail:'请双方回到原来的秤前，继续上一次的赎契商谈。',
    }],
  },
  'hear-offer':{requiresConfirmation:false,publicHints:{invalidArgs}},
  'agree-price':{publicHints:{invalidArgs}},
  'settle-one':{fieldConfirmation:true,requiresConfirmation:true,publicHints:{invalidArgs}},
  'settle-two':{fieldConfirmation:true,requiresConfirmation:true,publicHints:{invalidArgs}},
  [authored.returnRule.actionId]:{publicHints:{invalidArgs}},
  'equip-camera':{
    visibleWhen:{beforeInvestigation:true},
    publicHints:{invalidArgs,invalidPlacement:'请核对箱中物件和落位。'},
  },
  'shoot-ledger':exposure,
  'shoot-contract':{...exposure,visibleIfHolding:original},
  'show-ledger-photo':{visibleWhen:{actorPresent:holder},publicHints:evidenceHints},
  'show-contract':{visibleIfHolding:original,receiptFromEvidence:'contract-terms'},
  'verify-receipt':{visibleIfHolding:original},
  'compare-archive':{visibleWhen:{actorPresent:holder}},
  'read-wrist':{
    visibleWhen:{actorPresent:holder},
    labelVariants:[{when:{requires:['clinic-record']},label:'请本人出示腕签，与医棚簿联合核'}],
    conditionalGrants:[{when:{requires:['clinic-record']},grant:'clinic-match'}],
  },
  'inspect-clinic-record':{visibleWhen:{excludes:['wrist-tag']}},
  'confirm-identity':{
    identify:true,visibleWhen:{actorPresent:holder},requires:[],
    publicHints:{identityProofRequired:{text:'须当面辨貌，并到医棚核实目击经过与双联诊签。',
      requirement:'须当面辨貌，并核实目击经过与双联诊签。'}},
  },
};
const actions = authored.interactions
  .filter(action => actionIds.has(action.id))
  .map(({since,dataVersion,hiddenIf,confirmIdentity,offerId,visibleIf,cost = 1,...action}) => ({
    ...action,cost,...(visibleIf ? {visibleIf:[visibleIf]} : {}),...sceneRules[action.id],
  }));

const returnHolder = {actorMoves:[{actorId:holder,to:market}]};
const returnMerchant = {actorId:merchant,to:merchant};
const roadRules = {
  'market-broker':{
    actorMoves:[{actorId:holder,to:counter,when:mayEscort},returnMerchant],
    labelVariants:[{when:mayEscort,label:'陪勇者到中介所核对原页'}],
  },
  'market-witch':{actorMoves:[returnMerchant]},
  'market-clinic':{actorMoves:[returnMerchant]},
  'broker-market':{
    ...returnHolder,labelVariants:[{when:escorted,label:'与勇者同返公秤'}],
  },
  'broker-witch':{
    ...returnHolder,blockWhen:{
      when:{...escorted,requires:['receipt-verified']},
      reason:{code:'returnTogether',text:'已一起对完原页，请先陪勇者同返公秤。'},
    },
  },
};
const locationRules = {
  [market]:{reportDescription:true,descriptionVariants:[
    ...['settle-one','settle-two'].map(completedAction => ({
      when:{completedAction},description:authored.fieldDescriptions.exchanged,
    })),
    {when:{actorPresent:merchant},description:authored.fieldDescriptions.convened},
    {when:{actorPresent:holder},description:authored.fieldDescriptions.holder},
  ]},
  [clinic]:{requires:[],requiresAny:['clerk-lead','wrist-tag']},
};
const nodes = authored.nodes.filter(node => places.has(node.id)).map(({requires,...node}) => ({
  ...node,...(requires ? {requires:[requires]} : {}),...locationRules[node.id],
}));
const edges = authored.edges
  .filter(edge => places.has(edge.from) && places.has(edge.to))
  .map(({since,...edge}) => ({
    ...edge,label:'前往'+nodes.find(node => node.id === edge.to).label,...roadRules[edge.id],
  }));
const hotspots = Object.fromEntries(nodes.map(({id}) => [
  id,authored.hotspots[id].map(point => ({
    ...point,...(point.id === holder ? {confirmedLabel:authored.investigationSpeakerLabel(holder,{confirmed:true})} : {}),
    actions:[
      ...actions.filter(action => action.at === id && (action.hotspot ?? action.target) === point.id),
      ...edges.filter(edge => edge.from === id && (edge.hotspot ?? 'road') === point.id),
    ].map(action => action.id),
  })).filter(point => point.actions.length),
]));
const evidenceIds = new Set(actions.flatMap(({grant,conditionalGrants = []}) =>
  [grant,...conditionalGrants.map(effect => effect.grant)]).filter(Boolean));
const evidenceRules = {
  'receipt-verified':{textVariants:[{
    when:{completedAction:'show-ledger-photo'},sourceLabel:'付款账页，由勇者在公秤旁对照影像复核',
    text:'勇者逐项指认影像上的收讫手印和辛七票号：“进袋的是一两银子。这一栏给我的是票。”',
  }]},
  'wrist-tag':{textVariants:[{
    when:{requires:['clinic-match']},text:'本人腕签记着初六、乙九、左臂灼伤，已与施救簿联合核。',
  }]},
};
const evidence = [...evidenceIds].map(id => ({id,...authored.evidence[id],...evidenceRules[id]}));
const issuedTool = actions.find(action => action.id === 'equip-camera').instanceId;
const inventory = {...authored.inventory,items:authored.inventory.items.map(item =>
  item.instanceId === issuedTool ? {...item,useUnit:'张',useLabel:'用纸'} : item)};
const tradeEvidence = {
  id:'scale-exchange',source:authored.settlementPresentation.witness.source,sourceLabel:'公秤员当场见证',
  label:'当场称付与交契',sectionLabel:'本次称付',sectionIndex:2,
};
evidenceIds.add(tradeEvidence.id);
const proof = base.identityProofs;
const sources = proof.map(id => authored.evidence[id].source);
const atCounter = state => state.actorPositions[holder] === counter;
const quote = (id,tier) => {
  const {steps,...offer} = authored.offers[id];
  const paid = authored.settlementPresentation.formatMoney(offer);
  return {...offer,exchange:{actionId:id,consent:true,tier,
    steps:steps.map(step => typeof step === 'function' ? step(paid) : step)}};
};
const [returnSpeaker,returnQuote] = authored.investigationBeats[authored.returnRule.actionId].at(-1);
const {receiptPhotoAction,...settlementCopy} = authored.settlementPresentation;
const fieldOffers = {
  at:market,target:scale,parties:[holder,merchant],convene:'invite-parties',dispute:authored.dispute,
  prerequisites:[
    {when:{identified:true},reason:{code:'identityRequired',text:'请在集市向本人确认身份。'}},
    {when:{requires:['contract-terms'],holding:original},
      reason:{code:'contractRequired',text:'须见过本人展开的原契，并由他携契赴约。'}},
    {when:{actorPresent:witness},reason:{code:'witnessRequired',text:'须有在岗公秤员见证。'}},
  ],
  alreadyHere:{code:'alreadyHere',text:'双方都已到秤前。'},
  witnessedExchange:{
    transfer:{objectId:original.objectId,fromId:holder,toId:authored.contractRecipientId},witnessId:witness,
    returnRule:authored.returnRule,returnReasons:authored.returnReasons,evidence:tradeEvidence,
    reporting:{
      ...settlementCopy,configId:base.configId,returnedStep:authored.returnedStep,
      speaker:authored.investigationSpeakerLabel(returnSpeaker,{confirmed:true}),quote:returnQuote,
      resultVariants:[{
        when:{completedAction:receiptPhotoAction,requires:['receipt-verified']},
        result:values => settlementCopy.result({...values,verifiedFromPhoto:true}),
      }],
    },
  },
  offers:[
    {...quote('settle-one','other'),actionId:'hear-offer'},
    {...quote('settle-two','optimal'),actionId:'agree-price',previousOfferId:'settle-one',when:{requires:base.oldAccount}},
  ],
};
const actionEntries = records => Object.fromEntries(
  Object.entries(records).filter(([id]) => actionIds.has(id)));
const investigation = {
  investigationThoughtSpeaker:authored.investigationThoughtSpeaker,
  investigationSpeakerLabel:authored.investigationSpeakerLabel,
  investigationFeedback:() => [],
  investigationBeats:actionEntries(authored.investigationBeats),
  investigationBackdrops:actionEntries(authored.investigationBackdrops),
  investigationBeatVariants:{
    'read-wrist':authored.investigationBeatVariants['read-wrist'],
    'invite-parties':authored.investigationBeatVariants['invite-parties'],
    'market-broker':{when:(_before,after) => atCounter(after),beats:authored.investigationBeatVariants['market-broker'].beats},
    'broker-market':{when:atCounter,beats:authored.investigationBeatVariants['broker-market'].beats},
  },
  investigationLanes:authored.investigationLanes,
  investigationCards:Object.fromEntries([...evidenceIds].map(id => [id,authored.investigationCards[id]])),
  investigationLinks:authored.investigationLinks.filter(link =>
    evidenceIds.has(link.from.cardId) && evidenceIds.has(link.to.cardId)),
  investigationLeads:authored.investigationLeads.filter(lead => !lead.anchor || evidenceIds.has(lead.anchor.cardId)),
  investigationConditions:state => [
    ...(state.position === counter && atCounter(state) ? ['#with-holder-at-counter'] : []),
    ...(state.confrontation.convened ? ['#convened'] : []),
  ],
  showLanePrompts:true,
};

// Only the published room opts in. The same person can have different
// interaction points, and a dialogue backdrop alone is not a field target.
export const roomFieldControl = {
  participants:[holder,merchant,witness,'clerk','medic'],
  bindings:[
    {id:holder,at:market,hotspot:holder},
    {id:holder,at:counter,hotspot:'accompanying-hero'},
    {id:merchant,at:merchant,hotspot:merchant},
    {id:witness,at:market,hotspot:scale},
    {id:'clerk',at:counter,hotspot:'clerk'},
    {id:'medic',at:clinic,hotspot:'medic'},
  ],
};

export const desireAccountRuntimePack = {
  id:base.caseId,profile:base.profile,title:base.title,publicTitle:'欲望',regionId:'desire-market',
  version:'v04-desire-account-runtime-slice-6',configId:'desire-account-runtime-slice',
  contractVersion:'0.4',start:market,settlement:market,timeLimit:base.timeLimit,
  parTime:base.scoring.parTime,scoringPolicy:{id:'v04-base-time',...base.scoring},
  nodes,edges,hotspots,actions,evidence,investigation,
  inventory,fieldOffers,
  identityRule:{suspectId:holder,sources,proof,canonicalProof:true},
  actors:[
    {id:holder,at:market,visibleIf:['clerk-lead'],holds:[original.objectId]},
    {id:merchant,at:merchant},{id:witness,at:market},
  ],
};
